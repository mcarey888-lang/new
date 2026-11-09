import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  auth: { isLoaded: false, userId: null as string | null, getToken: vi.fn() },
  owner: "user_A" as string | null,
  network: null as null | ((state: { isConnected: boolean; isInternetReachable: boolean }) => void),
  revoked: null as null | (() => void),
  remember: vi.fn(), clearQueries: vi.fn(), platform: { OS: "android" },
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => f.auth }));
vi.mock("@react-native-community/netinfo", () => ({
  default: { addEventListener: (cb: typeof f.network) => { f.network = cb; return () => {}; } },
}));
vi.mock("react-native", () => ({ Platform: f.platform, Text: "Text", TouchableOpacity: "Button", View: "View" }));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaProvider: "SafeAreaProvider", SafeAreaView: "SafeAreaView" }));
vi.mock("react-native-gesture-handler", () => ({ GestureHandlerRootView: "GestureHandlerRootView" }));
vi.mock("react-native-keyboard-controller", () => ({ KeyboardProvider: "KeyboardProvider" }));
vi.mock("@tanstack/react-query", () => ({
  QueryClient: class { clear() { f.clearQueries(); } }, QueryClientProvider: "QueryClientProvider",
}));
vi.mock("@/constants/theme", () => ({ T: {} }));
vi.mock("@/utils/offlineOwnerRuntime", () => ({
  offlineOwner: {
    read: async () => f.owner,
    remember: async (owner: string) => { f.remember(owner); f.owner = owner; },
    subscribe: (cb: () => void) => { f.revoked = cb; return () => {}; },
    clear: async () => { f.owner = null; f.revoked?.(); },
  },
}));
vi.mock("@/context/AppContext", () => ({ AppProvider: "AppProvider", useApp: () => ({ isLoading: false }) }));
vi.mock("@/app/hike-tracking", async () => {
  const { useRecordingAuth, useLocalRecording } = await import("../context/LocalRecordingContext");
  return { default: () => {
    const auth = useRecordingAuth(), local = useLocalRecording();
    return React.createElement("Recorder", { owner: auth.userId, getToken: auth.getToken, leave: local?.leave });
  } };
});
import { OfflineRecordingGate } from "../components/OfflineRecordingGate";

describe("native restricted offline entry", () => {
  let tree: ReactTestRenderer;
  beforeEach(() => {
    f.auth.isLoaded = false; f.auth.userId = null; f.auth.getToken.mockReset();
    f.owner = "user_A"; f.platform.OS = "android"; f.remember.mockClear(); f.clearQueries.mockClear();
  });
  afterEach(async () => { if (tree) await act(async () => tree.unmount()); });
  async function mount() {
    await act(async () => { tree = create(<OfflineRecordingGate><online-app /></OfflineRecordingGate>); });
  }
  async function open() {
    await act(async () => tree.root.findAllByType("Button")[0].props.onPress());
  }
  it.each(["android", "ios"])("opens %s recorder while Clerk never resolves, without requesting a bearer token", async platform => {
    f.platform.OS = platform; await mount(); await open();
    const recorder = tree.root.findByType("Recorder");
    expect(recorder.props.owner).toBe("user_A");
    expect(await recorder.props.getToken()).toBeNull();
    expect(f.auth.getToken).not.toHaveBeenCalled();
    expect(tree.root.findAllByType("online-app")).toHaveLength(0);
  });
  it("does not offer local access on a first installation", async () => {
    f.owner = null; await mount();
    expect(tree.root.findAllByType("Button")).toHaveLength(0);
    expect(tree.root.findAllByType("Recorder")).toHaveLength(0);
  });
  it("leaves ordinary loaded online startup unchanged", async () => {
    f.auth.isLoaded = true; f.auth.userId = "user_A"; await mount();
    expect(tree.root.findAllByType("online-app")).toHaveLength(1);
    expect(tree.root.findAllByType("Recorder")).toHaveLength(0);
  });
  it("offers local recording when the device reports offline even if Clerk loaded", async () => {
    f.auth.isLoaded = true; f.auth.userId = "user_A"; await mount();
    await act(async () => f.network?.({ isConnected: false, isInternetReachable: false }));
    await open(); expect(tree.root.findByType("Recorder").props.owner).toBe("user_A");
  });
  it("never changes recording owner or unmounts on reconnection alone", async () => {
    await mount(); await open();
    await act(async () => f.network?.({ isConnected: true, isInternetReachable: true }));
    expect(tree.root.findByType("Recorder").props.owner).toBe("user_A");
  });
  it("never replaces the ordinary app or an in-progress online hike when signal is lost", async () => {
    f.auth.isLoaded = true; f.auth.userId = "user_A"; await mount();
    await act(async () => f.network?.({ isConnected: true, isInternetReachable: true }));
    await act(async () => f.network?.({ isConnected: false, isInternetReachable: false }));
    expect(tree.root.findAllByType("online-app")).toHaveLength(1);
    expect(tree.root.findAllByType("Button")).toHaveLength(0);
  });
  it("unmounts A's recorder when Clerk resolves B instead", async () => {
    await mount(); await open();
    f.auth.isLoaded = true; f.auth.userId = "user_B";
    await act(async () => tree.update(<OfflineRecordingGate><online-app /></OfflineRecordingGate>));
    expect(tree.root.findAllByType("Recorder")).toHaveLength(0);
    expect(tree.root.findAllByType("online-app")).toHaveLength(1);
  });
  it("revokes local entry and screen when logout clears the owner", async () => {
    await mount(); await open();
    await act(async () => { f.owner = null; f.revoked?.(); });
    expect(tree.root.findAllByType("Recorder")).toHaveLength(0);
  });
  it("lets a saved/discarded recorder return to a limited local landing, not paid screens", async () => {
    await mount(); await open();
    await act(async () => tree.root.findByType("Recorder").props.leave());
    expect(JSON.stringify(tree.toJSON())).toContain("Any saved hike stays on this device");
    expect(tree.root.findAllByType("online-app")).toHaveLength(0);
  });
  it("does not enable the native fallback in a web preview", async () => {
    f.platform.OS = "web"; await mount();
    expect(tree.root.findAllByType("Button")).toHaveLength(0);
    expect(tree.root.findAllByType("online-app")).toHaveLength(1);
  });
});
