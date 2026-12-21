import { AtkinsonHyperlegibleNext_400Regular } from "@expo-google-fonts/atkinson-hyperlegible-next/400Regular";
import { AtkinsonHyperlegibleNext_500Medium } from "@expo-google-fonts/atkinson-hyperlegible-next/500Medium";
import { AtkinsonHyperlegibleNext_700Bold } from "@expo-google-fonts/atkinson-hyperlegible-next/700Bold";
import { BricolageGrotesque_600SemiBold } from "@expo-google-fonts/bricolage-grotesque/600SemiBold";
import { BricolageGrotesque_700Bold } from "@expo-google-fonts/bricolage-grotesque/700Bold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/auth";
import { ThemePrefProvider, useThemePref } from "@/themePref";
import { useColors } from "@/theme";
import { AppLockProvider } from "@/lock";
import { ConfirmHost } from "@/ui/confirm";
import { OfflineBanner } from "@/ui/OfflineBanner";
import { StatusBarShield } from "@/ui/StatusBarShield";
import { Intro } from "@/ui/Intro";
import { ToastProvider } from "@/ui/Toast";

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function Routes() {
  const { user, loading } = useAuth();
  const [intro, setIntro] = useState(true); // once per cold start
  const endIntro = useCallback(() => setIntro(false), []);
  const c = useColors();
  const { scheme } = useThemePref();
  const [fontsLoaded] = useFonts({
    AtkinsonHyperlegibleNext_400Regular,
    AtkinsonHyperlegibleNext_500Medium,
    AtkinsonHyperlegibleNext_700Bold,
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
  });

  // Keep the splash up until fonts are ready and we know whether the saved login is still good.
  useEffect(() => {
    if (fontsLoaded && !loading) SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsLoaded, loading]);
  if (!fontsLoaded || loading) return null;

  return (
    <>
    <StatusBar style={scheme === "dark" ? "light" : "dark"} />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.paper } }}>
      {/* Signed out: only the auth screens exist. Signed in: only the app. Links to the wrong side are ignored. */}
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
    <StatusBarShield />
    <OfflineBanner />
    <ConfirmHost />
    {intro && <Intro onDone={endIntro} />}
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemePrefProvider>
        <AuthProvider>
          <ToastProvider>
            <AppLockProvider>
              <Routes />
            </AppLockProvider>
          </ToastProvider>
        </AuthProvider>
      </ThemePrefProvider>
    </SafeAreaProvider>
  );
}
