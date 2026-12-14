import { Link, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { api } from "@/api";
import { useAuth } from "@/auth";
import type { AuthResult } from "@/types";
import { Button } from "@/ui/Button";
import { Brand, Notice, Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useColors } from "@/theme";

/** Opened from the one-time login email: splitly://magic-login?uid=...&token=... Logs in straight away. */
export default function MagicLogin() {
  const { uid, token } = useLocalSearchParams<{ uid?: string; token?: string }>();
  const { acceptAuth } = useAuth();
  const c = useColors();
  const [failure, setError] = useState("");

  const tried = useRef(false); // the link works once; don't spend it twice if the screen re-renders

  const incomplete = !uid || !token;
  const error = incomplete ? "This login link is incomplete. Ask for a new one." : failure;
  useEffect(() => {
    if (tried.current || incomplete) return;
    tried.current = true;
    api<AuthResult>("/auth/magic-login/", { method: "POST", auth: false, body: { uid, token } })
      .then(acceptAuth)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not log you in."));
  }, [uid, token, acceptAuth, incomplete]);

  return (
    <Screen>
      <Brand />
      <Text variant="title">{error ? "That link didn't work" : "Logging you in…"}</Text>
      {error ? (
        <View style={{ gap: 16 }}>
          <Notice kind="error">{error}</Notice>
          <Link href="/forgot" asChild><Button title="Send a new link" /></Link>
        </View>
      ) : (
        <ActivityIndicator color={c.ink} size="large" style={{ alignSelf: "flex-start" }} />
      )}
    </Screen>
  );
}
