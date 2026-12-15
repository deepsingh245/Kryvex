import kryvexMark from "../../assets/images/kryvex-mark.png";
import kryvexMarkDark from "../../assets/images/kryvex-mark-dark.png";
import {
  Image,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
  inverse?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Shared native brand lockup for entry, vault, and privacy surfaces. */
export function BrandLogo({
  size = 44,
  showWordmark = true,
  inverse = false,
  style,
}: BrandLogoProps) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Kryvex"
      style={[styles.root, style]}
    >
      <Image
        source={inverse ? kryvexMarkDark : kryvexMark}
        resizeMode="contain"
        style={{
          width: size,
          height: size,
        }}
      />
      {showWordmark && (
        <Text
          accessible={false}
          style={[styles.wordmark, { color: inverse ? "#ffffff" : "#0f172a" }]}
        >
          KRYVEX
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: "row", alignItems: "center", gap: 10 },
  wordmark: {
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: 2.4,
  },
});
