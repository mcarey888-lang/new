/** Metro uses IOSAppleSignIn.ios.tsx on iOS. No Apple SDK hook on Android/web. */
export default function IOSAppleSignIn(_props: {
  mode: "sign_in" | "sign_up";
  disabled: boolean;
  onBusy: (value: boolean) => void;
  onError: (message: string | null) => void;
  onSuccess: (outcome?: "login" | "sign_up") => void;
}) { return null; }
