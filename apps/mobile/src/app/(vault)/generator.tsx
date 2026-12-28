import { Redirect } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { PasswordGeneratorPanel } from "@/components/PasswordGeneratorPanel";
import {
  LockButton,
  ThemeToggleButton,
} from "@/components/layout/HeaderActions";
import { TopBar } from "@/components/layout/TopBar";
import { makeStyles } from "@/providers/ThemeProvider";
import { useVault } from "@/providers/VaultProvider";

// Gated the same way as every other screen (SIGNED_OUT -> /sign-in) for UI
// consistency, even though generating a password needs no vault key —
// same as web's /generator route.
export default function GeneratorScreen() {
  const { state } = useVault();
  const styles = useStyles();

  if (state.status === "SIGNED_OUT") return <Redirect href="/sign-in" />;

  return (
    <View style={styles.root}>
      <TopBar
        title="Generator"
        right={
          <>
            <ThemeToggleButton />
            {state.status === "UNLOCKED" && <LockButton />}
          </>
        }
      />
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.lead}>
          Strong, random passwords from this phone&apos;s secure random source.
          Copies clear from the clipboard automatically.
        </Text>
        <PasswordGeneratorPanel />
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.background },
  container: { padding: 16, gap: 14, paddingBottom: 32 },
  lead: { fontSize: 14, color: c.textSecondary, lineHeight: 20 },
}));
