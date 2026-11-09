import React, { createContext, useContext } from "react";
import { useAuth } from "@clerk/expo";

export const LocalRecordingContext = createContext<{
  owner: string; leave: () => void;
} | null>(null);
export const useLocalRecording = () => useContext(LocalRecordingContext);
const noServerToken = async () => null;

/** Deliberately separate from Clerk: only the local recorder/AppContext use this. */
export function useRecordingAuth() {
  const auth = useAuth();
  const local = useLocalRecording();
  return local ? { userId: local.owner, getToken: noServerToken } : auth;
}
